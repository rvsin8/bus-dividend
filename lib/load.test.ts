import {gzipSync} from 'node:zlib';
import {it,expect} from 'vitest';
import {decodeSnapshotBytes} from './load';
import {checksum} from './export';
import {bytes} from '../tests/fixtures/v12/source';
it('decodes the compressed source with an identical evidence fingerprint',async()=>{const plain=await decodeSnapshotBytes(bytes),compressed=await decodeSnapshotBytes(gzipSync(bytes));expect(compressed).toEqual(plain);expect(await checksum(compressed)).toBe(await checksum(plain));});
it('accepts already HTTP-decoded JSON and rejects corrupt payloads',async()=>{expect((await decodeSnapshotBytes(bytes)).speed_rows).toHaveLength(2668);await expect(decodeSnapshotBytes(new TextEncoder().encode('{}'))).rejects.toThrow();await expect(decodeSnapshotBytes(new Uint8Array([0x1f,0x8b,0,0]))).rejects.toThrow();});

it('accepts only byte-identical data when the verified build fingerprint is supplied',async()=>{
 const exact=await checksum(JSON.parse(bytes.toString('utf8')));
 const loaded=await decodeSnapshotBytes(gzipSync(bytes),exact);
 expect(loaded.speed_rows.length).toBe(2668);
 await expect(decodeSnapshotBytes(bytes,'0'.repeat(64))).rejects.toThrow(/differs/);
});
