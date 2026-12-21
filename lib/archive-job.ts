import type {Study} from './types';
import {validateStudy} from './study';
import {reportZip} from './export';
/** Same portable archive contract in worker and test runtimes. */
export async function buildArchive(study:Study):Promise<Blob>{return reportZip(await validateStudy(study));}
