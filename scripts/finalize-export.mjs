// Next static notFound output can be served as HTTP200 by a static file server.
// Keep the development-only specimen in source, out of the deployable artifact.
import {rm} from 'node:fs/promises';
await rm(new URL('../out/type-specimen/',import.meta.url),{recursive:true,force:true});
console.log('Excluded development-only specimen from production export.');
