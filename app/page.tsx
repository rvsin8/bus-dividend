import {readFile} from 'node:fs/promises';
import path from 'node:path';
import Workbench from '@/components/workbench';
import {analyze,validateSnapshot} from '@/lib/analysis';
import {routeStory} from '@/lib/route-story';
import {DEFAULT_CONFIG} from '@/lib/types';

export default async function Home() {
  const snapshot=validateSnapshot(JSON.parse(await readFile(path.join(process.cwd(),'public/data/snapshot.json'),'utf8')));
  const opening=routeStory(analyze(snapshot,'M15+',DEFAULT_CONFIG),DEFAULT_CONFIG,snapshot);
  const sourceSHA=(await readFile(path.join(process.cwd(),'public/data/snapshot.sha256'),'utf8')).trim();
  return <Workbench opening={opening} sourceSHA={sourceSHA}/>;
}
