import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';

export function readCitationMetadata(png) {
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
  const fields = {};
  for (let pos = 8; pos + 12 <= png.length;) {
    const length = png.readUInt32BE(pos);
    assert.ok(pos + length + 12 <= png.length, 'Invalid PNG chunk length');
    if (png.toString('ascii', pos + 4, pos + 8) === 'iTXt') {
      const bytes = png.subarray(pos + 8, pos + 8 + length);
      const keyEnd = bytes.indexOf(0);
      const languageEnd = bytes.indexOf(0, keyEnd + 3);
      const translatedEnd = bytes.indexOf(0, languageEnd + 1);
      assert.ok(keyEnd > 0 && languageEnd >= keyEnd + 3 && translatedEnd > languageEnd);
      const text = bytes.subarray(translatedEnd + 1);
      fields[bytes.toString('ascii', 0, keyEnd)] =
        (bytes[keyEnd + 1] ? inflateSync(text) : text).toString('utf8');
    }
    pos += length + 12;
  }
  return fields;
}
