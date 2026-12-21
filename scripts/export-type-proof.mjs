// Render the actual dev-only specimen component for QA when Next dev exceeds host memory.
import ts from 'typescript';
import Module,{createRequire} from 'node:module';
import path from 'node:path';
import {mkdir,readFile,writeFile,symlink} from 'node:fs/promises';
process.env.NODE_ENV='development';
const root=process.cwd(),source=path.join(root,'app/type-specimen/page.tsx'),code=ts.transpileModule(await readFile(source,'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const compiled=new Module(source);compiled.filename=source;compiled.paths=Module._nodeModulePaths(path.dirname(source));compiled.require=createRequire(source);compiled._compile(code,source);
const React=compiled.require('react'),{renderToStaticMarkup}=compiled.require('react-dom/server');const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bus Dividend typography proof — development only</title><link rel="stylesheet" href="/proof.css"></head><body>'+renderToStaticMarkup(React.createElement(compiled.exports.default))+'</body></html>';
const dest=path.join(root,'docs/next-phase/type-proof');await mkdir(dest+'/type-specimen',{recursive:true});await writeFile(dest+'/index.html',html);await writeFile(dest+'/type-specimen/index.html',html);await writeFile(dest+'/proof.css',await readFile('app/globals.css','utf8'));for(const folder of ['fonts','type-study'])try{await symlink(path.relative(dest,path.join(root,'public',folder)),path.join(dest,folder),'dir');}catch(e){if(e.code!=='EEXIST')throw e;}
console.log('Rendered actual dev-only React specimen; no production route enabled.');
