import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
const input=readFileSync('public/data/snapshot.json'),compressed=gzipSync(input,{level:9});writeFileSync('public/data/snapshot.json.gz',compressed);console.log(JSON.stringify({sourceBytes:input.length,gzipBytes:compressed.length}));
