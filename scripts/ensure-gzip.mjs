// Preserve the published compressed artifact when its decoded bytes are current.
// Different operating systems and zlib versions may encode the same bytes differently.
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';

export function ensureGzip(path,input){
  let existing;
  try{existing=readFileSync(path);}
  catch(error){if(error.code!=="ENOENT")throw error;}
  if(existing){
    try{if(gunzipSync(existing).equals(input))return existing;}
    catch(error){if(!["Z_DATA_ERROR","Z_BUF_ERROR","Z_NEED_DICT"].includes(error.code))throw error;}
  }
  const compressed=gzipSync(input,{level:9});
  writeFileSync(path,compressed);
  return compressed;
}
