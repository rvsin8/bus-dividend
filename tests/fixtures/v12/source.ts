import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import type {Snapshot} from '../../../lib/types';
export const bytes=gunzipSync(readFileSync('tests/fixtures/v12/snapshot.json.gz'));
export const snapshot:Snapshot=JSON.parse(bytes.toString('utf8'));
