import {readFileSync} from 'node:fs';
import {ensureGzip} from './ensure-gzip.mjs';
const input=readFileSync('public/data/snapshot.json'),compressed=ensureGzip('public/data/snapshot.json.gz',input);
console.log(JSON.stringify({sourceBytes:input.length,gzipBytes:compressed.length}));
