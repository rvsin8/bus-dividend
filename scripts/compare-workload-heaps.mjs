// Summarize the original workload's 0/20/40 snapshots without retaining audit contents in receipts.
import {readFile, readdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
const directory = process.argv[2];
if (!directory) throw new Error('Provide a directory containing start, end and late snapshots.');
const summary = [];
const stages = [['start',0],['end',20],['late',40]];
for (const name of await readdir(directory)) {
  const match = /^cycle-(\d+)\.heapsnapshot\.gz$/.exec(name);
  if (match) stages.push(['cycle-' + match[1], Number(match[1])]);
}
stages.sort((a,b)=>a[1]-b[1]);
for (const [file,cycle] of stages) {
  const heap = JSON.parse(gunzipSync(await readFile(path.join(directory,file+'.heapsnapshot.gz'))));
  const fields = heap.snapshot.meta.node_fields, type = fields.indexOf('type');
  const size = fields.indexOf('self_size'), names = heap.snapshot.meta.node_types[type];
  const totals = {};
  const timeline = {LayoutShift:0,LayoutShiftAttribution:0,DOMRectReadOnly:0,PerformanceEventTiming:0};
  const name = fields.indexOf('name');
  for (let i=0; i<heap.nodes.length; i+=fields.length) {
    const key=names[heap.nodes[i+type]];
    const entry=totals[key]??={count:0,bytes:0};
    if (key === 'native') {
      const nativeType = heap.strings[heap.nodes[i+name]];
      if (Object.hasOwn(timeline,nativeType)) timeline[nativeType]++;
    }
    entry.count++;
    entry.bytes+=heap.nodes[i+size];
  }
  summary.push({cycle,totals,timeline});
}
await writeFile(path.join(directory,'heap-series.json'),JSON.stringify({
  note:'Snapshot node counts and shallow bytes. These do not establish a global bound on compiled code.',summary
},null,2)+'\n');
