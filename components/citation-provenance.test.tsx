// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {analyze} from '../lib/analysis';
import {DEFAULT_CONFIG,type Snapshot} from '../lib/types';
import {CitationProvenance} from './citation-provenance';

const snapshot:Snapshot=JSON.parse(readFileSync('public/data/snapshot.json','utf8'));
const sourceHash=readFileSync('public/data/snapshot.sha256','utf8').trim();
const manifest=JSON.parse(readFileSync('public/data/source-manifest.json','utf8'));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('reads bundled evidence on demand, rejects a damaged index and retries with the pinned archive',async()=>{
  const user=userEvent.setup(),get=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({...manifest,branchContext:'damaged'})})
    .mockResolvedValueOnce({ok:true,json:async()=>manifest});
  vi.stubGlobal('fetch',get);
  render(<CitationProvenance result={analyze(snapshot,'M14+',DEFAULT_CONFIG)} config={DEFAULT_CONFIG} snapshot={snapshot} sourceHash={sourceHash}/>);
  expect(get).not.toHaveBeenCalled();
  await user.click(screen.getByText('How this result was calculated'));
  await user.click(await screen.findByRole('button',{name:'Retry archive index'}));
  expect(await screen.findByText(/The camera register lists M14 SBS/)).toBeTruthy();
  expect(screen.getByRole('link',{name:'Original monthly speed response (gzip)'}).getAttribute('href')).toBe('/data/raw/monthly-speeds.json.gz');
  expect(screen.getAllByText(/No complete figure/).length).toBeGreaterThan(0);
});
it('withholds links to raw files from a different snapshot',async()=>{
  const user=userEvent.setup();
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>manifest}));
  render(<CitationProvenance result={analyze(snapshot,'M15+',DEFAULT_CONFIG)} config={DEFAULT_CONFIG} snapshot={snapshot} sourceHash={'1'.repeat(64)}/>);
  await user.click(screen.getByText('How this result was calculated'));
  expect(await screen.findByText(/raw archive belongs to a different snapshot|current archive belongs to a different snapshot/i)).toBeTruthy();
  expect(screen.queryByRole('link',{name:'Original monthly speed response (gzip)'})).toBeNull();
});
