import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {gzipSync,gunzipSync} from 'node:zlib';
import {ensureGzip} from './ensure-gzip.mjs';

test('gzip generation preserves equivalent published bytes and replaces stale, corrupt or absent artifacts',()=>{
  const dir=mkdtempSync(join(tmpdir(),'bus-gzip-')),output=join(dir,'snapshot.gz'),original=Buffer.from('frozen evidence '.repeat(500)),changed=Buffer.from('updated evidence');
  try{
    const alternative=gzipSync(original,{level:1});
    writeFileSync(output,alternative);
    assert.deepEqual(ensureGzip(output,original),alternative);
    assert.deepEqual(readFileSync(output),alternative);
    assert.deepEqual(gunzipSync(ensureGzip(output,changed)),changed);
    writeFileSync(output,Buffer.from('not gzip'));
    assert.deepEqual(gunzipSync(ensureGzip(output,changed)),changed);
    writeFileSync(output,gzipSync(changed).subarray(0,12));
    assert.deepEqual(gunzipSync(ensureGzip(output,changed)),changed);
    rmSync(output);
    assert.deepEqual(gunzipSync(ensureGzip(output,original)),original);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
