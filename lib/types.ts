export type SpeedRow={month:string;borough:string;day_type:string;trip_type:string;route_id:string;period:string;total_operating_time:string;total_mileage:string;average_speed:string};
export type EventRow={route:string;program:string;implementation_date:string};
export type Segment={year:string;month:string;route_id:string;direction:string;day_of_week:string;hour_of_day:string;timepoint_stop_name:string;next_timepoint_stop_name:string;timepoint_stop_latitude:string;timepoint_stop_longitude:string;next_timepoint_stop_latitude:string;next_timepoint_stop_longitude:string;average_road_speed:string;average_travel_time:string;road_distance:string;bus_trip_count:string;stop_order:string};
export type Source={id:string;title:string;url:string;query_url:string;rows:number;updated_at:string};
export type Snapshot={study_routes?:string[];schema:string;retrieved_at:string;sources:Source[];route_crosswalk:Record<string,string>;speed_rows:SpeedRow[];events:EventRow[];segments:Segment[];segment_slice:{year:number;month:number;day:string;hour:number};validation:{mileage_hour_ratio_verified:number;duplicate_keys:number};geography_source:string;notes:string[]};
export type Config={window:3|6|12;day:'1'|'2';period:'All'|'Peak'|'Off-Peak';method:'before_after'|'year_matched'|'control';control:string;warningDays:0|60};
export type Monthly={month:string;speed:number;miles:number;hours:number;rows:number};
export type Result={route:string;borough:string;event:EventRow|null;priorAble:boolean;preMonths:string[];postMonths:string[];pre:Monthly|null;post:Monthly|null;delta:number|null;pct:number|null;netDelta:number|null;netPct:number|null;controlPre:number|null;controlPost:number|null;status:string;valid:boolean;coverage:number;series:Monthly[]};
export type Cost={annualCost:number;note:string};
export type Study={id:string;title:string;note:string;createdAt:string;config:Config;route:string;borough:string;costs:Record<string,Cost>;checksum:string;snapshot:Snapshot};
export const DEFAULT_CONFIG:Config={window:3,day:'1',period:'All',method:'before_after',control:'M1',warningDays:60};
export const COHORT=['M15+','M23+','B44+','B46+','Q44+','BX12+','B41','S79+','M60+','Q53+'];
export const CONTROLS=['M1','M5','B48','B49'];
export const SOURCE_IDS=['cudb-vcni','ki2b-sg5y','kufs-yh3x'];

/** Source snapshots created before the full register used a fixed ten-route report. */
export function studyRoutes(snapshot?:Snapshot|null):string[] {
  return snapshot?.study_routes ?? COHORT;
}
export function isRouteId(value:unknown):value is string {
  return typeof value==='string' && /^[A-Z]{1,4}[0-9]{1,3}[A-Z]?\+?$/.test(value);
}
