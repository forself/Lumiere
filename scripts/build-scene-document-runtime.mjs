import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildStandaloneRuntime} from './build-standalone-runtime.mjs';
import {validateSceneRuntime} from '../src/frontend/runtime/scene-document-export.js';

const root=fileURLToPath(new URL('../',import.meta.url)),output='src/frontend/runtime/scene-document-runtime.json';
export async function buildSceneDocumentRuntime({write=true}={}){
 const runtime=await buildStandaloneRuntime({root,entry:'src/frontend/runtime/scene-document-standalone-entry.js'});validateSceneRuntime(runtime);
 if(write)await fs.writeFile(path.join(root,output),JSON.stringify(runtime)+'\n');return runtime;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const check=process.argv.includes('--check'),runtime=await buildSceneDocumentRuntime({write:!check});
 if(check&&(await fs.readFile(path.join(root,output),'utf8'))!==JSON.stringify(runtime)+'\n')throw Error('完整場景執行包已過期，請重新建立。');
 console.log(`${check?'PASS':'BUILT'} scene document runtime: ${runtime.modules.length} modules, ${Buffer.byteLength(JSON.stringify(runtime))} bytes`);
}
