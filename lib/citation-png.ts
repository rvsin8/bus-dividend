/** PNG iTXt uses a Latin-1 keyword and untranslated, uncompressed UTF-8 text. */
const encoder=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  let crc=n;
  for(let bit=0;bit<8;bit++) crc=crc&1 ? (crc>>>1)^0xedb88320 : crc>>>1;
  return crc>>>0;
});

function internationalText(keyword:string, value:string) {
  const data=encoder.encode(keyword+'\0\0\0\0\0'+value);
  const chunk=new Uint8Array(12+data.length);
  const view=new DataView(chunk.buffer);
  view.setUint32(0,data.length);
  chunk.set(encoder.encode('iTXt'),4);
  chunk.set(data,8);
  let crc=0xffffffff;
  for (const byte of chunk.subarray(4,-4)) crc=(crc>>>8)^crcTable[(crc^byte)&255];
  view.setUint32(chunk.length-4,(crc^0xffffffff)>>>0);
  return chunk;
}

export async function annotateCitationPNG(png:Blob, caption:string, studyURL:string, manifest:unknown) {
  const tail=new Uint8Array(await png.slice(-12).arrayBuffer());
  if(tail.length!==12 || String.fromCharCode(...tail.subarray(4,8))!=='IEND')
    throw new Error('The citation renderer produced an invalid PNG.');
  return new Blob([
    png.slice(0,-12),internationalText('Description',caption),
    internationalText('StudyURL',studyURL),internationalText('CitationManifest',JSON.stringify(manifest)),
    png.slice(-12),
  ],{type:'image/png'});
}
