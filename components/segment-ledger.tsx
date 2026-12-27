import {useState} from 'react';
import {displayRoute, monthLabel} from '@/lib/analysis';
import type {Segment, Snapshot} from '@/lib/types';
import styles from './segment-ledger.module.css';

type Row = {segment: Segment; index: number; order: number | null};

const directionName = (direction: string) => direction.trim() || 'Not supplied';

// stop_order was not required by older snapshots. Do not turn missing or
// malformed values into a position, or infer an uninterrupted route.
function observedOrder(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (!/^\d+$/.test(String(value).trim())) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function sourceOrder(a: Row, b: Row): number {
  const direction = a.segment.direction.localeCompare(b.segment.direction, 'en');
  if (direction) return direction;
  if (a.order === b.order) return a.index - b.index;
  if (a.order === null) return 1;
  if (b.order === null) return -1;
  return a.order - b.order;
}

export function SegmentLedger({route, segments, slice}: {
  route: string;
  segments: readonly Segment[];
  slice: Snapshot['segment_slice'];
}) {
  const [direction, setDirection] = useState<string | null>(null);
  const [sort, setSort] = useState<'order' | 'speed'>('order');
  const directions = Array.from(new Set(segments.map(s => s.direction))).sort((a, b) => a.localeCompare(b, 'en'));
  // A newly imported snapshot can omit a previously selected direction.
  const active = direction !== null && directions.includes(direction) ? direction : null;
  const rows: Row[] = segments.map((segment, index) => ({segment, index, order: observedOrder(segment.stop_order)}));
  const orderCounts = new Map<string, number>();
  for (const row of rows) {
    if (row.order === null) continue;
    const key = JSON.stringify([row.segment.direction, row.order]);
    orderCounts.set(key, (orderCounts.get(key) ?? 0) + 1);
  }
  const visible = rows.filter(row => active === null || row.segment.direction === active)
    .sort((a, b) => (sort === 'speed' ? Number(a.segment.average_road_speed) - Number(b.segment.average_road_speed) : 0) || sourceOrder(a, b));
  // Keep one zero-based mph scale across all directions and sorts on this route.
  const scale = Math.max(1, Math.ceil(rows.reduce((max, row) => Math.max(max, Number(row.segment.average_road_speed)), 0)));
  const sliceLabel = `${slice.day} · ${String(slice.hour).padStart(2, '0')}:00 · ${monthLabel(`${slice.year}-${String(slice.month).padStart(2, '0')}`, true)}`;

  return <section className={styles.ledger} aria-labelledby="segment-ledger-title">
    <div className={styles.heading}>
      <div className={styles.titleRow}><h2 id="segment-ledger-title">Segment inspection</h2><span className={styles.routeName}>{displayRoute(route)}</span></div>
      <p className={styles.slice}>Saved slice · {sliceLabel}</p>
      <p>Read the observed timepoint pairs as separate source records. The map stays in geographic context; filtering changes this ledger only.</p>
    </div>
    {rows.length > 0 ? <>
      <div className={styles.controls}>
        <label>Direction
          <select aria-label="Segment direction" value={active === null ? 'all' : `direction:${active}`}
            onChange={event => setDirection(event.target.value === 'all' ? null : event.target.value.slice('direction:'.length))}>
            <option value="all">All observed directions</option>
            {directions.map(d => <option key={d} value={`direction:${d}`}>{directionName(d)}</option>)}
          </select>
        </label>
        <label>Order
          <select aria-label="Segment sort order" value={sort} onChange={event => setSort(event.target.value === 'speed' ? 'speed' : 'order')}>
            <option value="order">Reported stop order</option>
            <option value="speed">Slowest speed first</option>
          </select>
        </label>
      </div>
      <p className={styles.rowCount} role="status">{visible.length} of {rows.length} observed records · {active === null ? 'all directions' : `direction ${directionName(active)}`}</p>
      <table aria-label="Observed segment run sheet" className={styles.table}>
        <colgroup><col className={styles.pairCol}/><col className={styles.speedCol}/><col className={styles.sampleCol}/></colgroup>
        <thead><tr>
          <th scope="col">Timepoint pair</th>
          <th scope="col">Speed (mph)<span className={styles.axis} aria-hidden="true"><span>0</span><span>{scale}</span></span></th>
          <th scope="col">Travel / sample</th>
        </tr></thead>
        <tbody>{visible.map(({segment: s, index, order}) => {
          const repeated = order !== null && (orderCounts.get(JSON.stringify([s.direction, order])) ?? 0) > 1;
          return <tr key={index}>
            <td>
              <div className={styles.record}>
                <span className={styles.direction}>Direction {directionName(s.direction)}</span>
                <span>{order === null ? 'Order unavailable' : `Order ${order}`}{repeated ? ' · repeated' : ''}</span>
              </div>
              <div className={styles.pair}>
                <span><span className="sr-only">From: </span>{s.timepoint_stop_name}</span>
                <span><span className="sr-only">To: </span>{s.next_timepoint_stop_name}</span>
              </div>
            </td>
            <td className={styles.speed}>
              <strong>{Number(s.average_road_speed).toFixed(1)} <span>mph</span></strong>
              <div className={styles.bar} aria-hidden="true"><span style={{width:`${Number(s.average_road_speed) / scale * 100}%`}}/></div>
            </td>
            <td className={styles.sample}>
              <span><strong>{Number(s.average_travel_time).toFixed(1)}</strong> min</span>
              <span><strong>{s.bus_trip_count}</strong> trips</span>
            </td>
          </tr>;
        })}</tbody>
      </table>
      <p className={styles.note}>Bars start at zero and use the same {scale} mph ceiling for this route. Repeated orders remain separate records; missing orders are not inferred, and gaps do not establish a complete itinerary.</p>
    </> : <p className={styles.empty}>No segment observations for this route in the saved time slice.</p>}
    <p className={styles.caution}>Segment speeds are descriptive and separate from the monthly audit outcome. Dwell-time decomposition is unavailable. <a href="https://data.ny.gov/d/kufs-yh3x" target="_blank" rel="noreferrer">MTA segment speed source</a>.</p>
  </section>;
}
