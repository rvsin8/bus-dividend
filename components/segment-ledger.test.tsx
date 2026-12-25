// @vitest-environment jsdom
import {afterEach, describe, expect, it} from 'vitest';
import {cleanup, render, screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Segment} from '@/lib/types';
import {snapshot} from '../tests/fixtures/v12/source';
import {SegmentLedger} from './segment-ledger';

afterEach(cleanup);
const baseline = snapshot.segments.filter(s => s.route_id === 'M15+');
const tableRows = () => within(screen.getByRole('table', {name: 'Observed segment run sheet'})).getAllByRole('row').slice(1);
const speedOf = (row: HTMLElement) => Number(within(row).getAllByRole('cell')[1].textContent?.replace('mph',''));

describe('segment run sheet', () => {
  it('retains repeated M15 source observations and uses one speed scale when filtering or sorting', async () => {
    const user = userEvent.setup();
    render(<SegmentLedger route="M15+" segments={baseline} slice={snapshot.segment_slice}/>);
    expect(tableRows()).toHaveLength(9);
    expect(screen.getAllByText('Order 6 · repeated')).toHaveLength(2);
    expect(screen.getByText('Saved slice · Tuesday · 08:00 · Sep 2026')).toBeTruthy();
    const firstSpeed = baseline.find(s => s.direction === 'N' && s.stop_order === '1')!;
    const barWidth = tableRows()[0].querySelector<HTMLElement>('[style*="width:"]')?.style.width;
    expect(Number.parseFloat(barWidth ?? '')).toBeCloseTo(Number(firstSpeed.average_road_speed)/12*100, 8);
    await user.selectOptions(screen.getByLabelText('Segment direction'), 'direction:N');
    expect(tableRows()).toHaveLength(6);
    expect(screen.getAllByText('Order 6 · repeated')).toHaveLength(2);
    expect(tableRows()[0].querySelector<HTMLElement>('[style*="width:"]')?.style.width).toBe(barWidth);
    await user.selectOptions(screen.getByLabelText('Segment sort order'), 'speed');
    const northSpeeds = tableRows().map(speedOf);
    expect(northSpeeds).toEqual([...northSpeeds].sort((a,b)=>a-b));
    await user.selectOptions(screen.getByLabelText('Segment direction'), 'direction:S');
    expect(tableRows()).toHaveLength(3);
    expect(screen.queryByText('Direction N')).toBeNull();
    expect(screen.getByText(/same 12 mph ceiling/)).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Segment direction'), 'all');
    expect(tableRows()).toHaveLength(9);
  });
  it('does not invent an order and updates the label for an imported slice', async () => {
    const user = userEvent.setup();
    const rows: Segment[] = [
      {...baseline[0], direction:'N', stop_order:'invalid', average_road_speed:'0', timepoint_stop_name:'Unordered source'},
      {...baseline[0], direction:'N', stop_order:'4', timepoint_stop_name:'Reported source'},
      {...baseline[0], direction:'S', stop_order:'2', timepoint_stop_name:'Other direction'},
    ];
    const slice = {year:2026, month:10, day:'Thursday', hour:17};
    const {rerender} = render(<SegmentLedger route="M15+" segments={rows} slice={slice}/>);
    expect(screen.getByText('Saved slice · Thursday · 17:00 · Oct 2026')).toBeTruthy();
    expect(tableRows()[0].textContent).toContain('Reported source');
    expect(screen.getByText('Order unavailable')).toBeTruthy();
    expect(tableRows()[1].querySelector<HTMLElement>('[style*="width:"]')?.style.width).toBe('0%');
    await user.selectOptions(screen.getByLabelText('Segment direction'), 'direction:S');
    expect(tableRows()).toHaveLength(1);
    rerender(<SegmentLedger route="M15+" segments={rows.slice(0,2)} slice={slice}/>);
    expect((screen.getByLabelText('Segment direction') as HTMLSelectElement).value).toBe('all');
    expect(tableRows()).toHaveLength(2);
    rerender(<SegmentLedger route="M15+" segments={[]} slice={slice}/>);
    expect(screen.getByText(/No segment observations/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
