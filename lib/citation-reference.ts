import {CONTROLS, type Config} from './types';

const periods = {a:'All', p:'Peak', o:'Off-Peak'} as const;
const methods = {b:'before_after', y:'year_matched', c:'control'} as const;

/** A printable, offline-decodable reference. The full SHA and canonical URL travel in the PNG. */
export function citationID(route:string, config:Config, source:string) {
  if (!/^[0-9a-f]{64}$/.test(source)) return null;
  const period = config.period === 'All' ? 'a' : config.period === 'Peak' ? 'p' : 'o';
  const method = config.method === 'before_after' ? 'b' : config.method === 'year_matched' ? 'y' : 'c';
  const settings = config.window + (config.day === '1' ? 'w' : 'e') + period + method +
    (config.warningDays === 60 ? '6' : '0') + config.control;
  return [route.replace('+','SBS'),settings,source.slice(0,12)].join('.');
}

export function readCitationID(search:string) {
  const value=new URLSearchParams(search).get('c');
  if (!value) return null;
  const parts=/^([A-Z0-9]{1,30})\.(3|6|12)([we])([apo])([byc])([60])([A-Z0-9]+)\.([a-f0-9]{12})$/.exec(value);
  if (!parts || !CONTROLS.includes(parts[7])) return null;
  const config:Config={
    window:Number(parts[2]) as Config['window'],
    day:parts[3]==='w' ? '1' : '2',
    period:periods[parts[4] as keyof typeof periods],
    method:methods[parts[5] as keyof typeof methods],
    warningDays:parts[6]==='6' ? 60 : 0,
    control:parts[7],
  };
  return {route:parts[1].replace(/SBS$/,'+'),config,sourcePrefix:parts[8]};
}
